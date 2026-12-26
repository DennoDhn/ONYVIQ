# Datenschutzerklärung

> **ENTWURF – NICHT GEPRÜFT, NICHT VERÖFFENTLICHEN.** Dieser Text ist eine Arbeitsgrundlage und keine Rechtsberatung. Eine Fachperson muss ihn prüfen, bevor er gilt. Angaben in 【Klammern】 fehlen und stammen vom Betreiber. Technischer Stand: v0.11.0.

## 1. Verantwortlich

【Name, Anschrift, E-Mail wie im Impressum】
Datenschutzbeauftragte Person: 【falls nötig】

## 2. Das Wichtigste

- Für ein Konto brauchst du E-Mail-Adresse, Passwort und Nickname. Nach deinem richtigen Namen fragen wir nicht.
- Wir verwenden keine Werbung, keine fremden Analysedienste und keine Cookies zur Wiedererkennung über andere Seiten. Wir zählen selbst, wie die App genutzt wird, und zeigen nur Summen. Du kannst dem widersprechen.
- Private Nachrichten sehen nur die Beteiligten. Sie sind auf dem Weg verschlüsselt, aber **nicht Ende-zu-Ende**: Wer den Server verwaltet, könnte technisch auf sie zugreifen. Das Moderationsteam sieht eine private Nachricht nur, wenn eine beteiligte Person sie meldet.
- Du kannst deine Daten in der App herunterladen und dein Konto dort löschen.

## 3. Welche Daten wir verarbeiten

| Daten | Wofür | Rechtsgrundlage (zu prüfen) | Wie lange |
|---|---|---|---|
| E-Mail-Adresse, Passwort als Prüfwert (Argon2id) | Konto, Anmeldung, Zurücksetzen | Vertrag, Art. 6 Abs. 1 b DSGVO | bis zur Löschung des Kontos |
| Geburtsdatum bei der Registrierung | Prüfung auf 18 Jahre | 【Art. 6 Abs. 1 b, c oder f】 | wird sofort geprüft und **nicht gespeichert**; gespeichert wird nur der Zeitpunkt der Bestätigung |
| Version und Zeitpunkt der Zustimmung zu den Bedingungen | Nachweis | 【Art. 6 Abs. 1 b oder f】 | bis zur Löschung des Kontos |
| Vorregistrierung: Zeitpunkt, Zugehörigkeit zur Gründungskampagne, Zeitpunkt der Freigabe und der Auszeichnung | Platz vormerken, Zugang freigeben, Auszeichnung einmalig vergeben | Vertrag (Art. 6 Abs. 1 b, vorvertraglich) | bis zur Löschung des Kontos |
| E-Mails zur Vorregistrierung: Bestätigungslink, Bestätigung, Nachricht zum Start | Konto bestätigen und über den Zugang informieren | Vertrag | siehe „Von uns verschickte E-Mails“ |
| Nickname, Status, Interessen, Text über dich, Rank, Titel | Profil für andere Mitglieder | Vertrag; für das Interesse „Flirt“ siehe offene Fragen | bis du sie änderst oder das Konto löschst |
| Nachrichten und Reaktionen in Räumen | öffentliches Gespräch | Vertrag | 90 Tage |
| Private Nachrichten, Anfragen, Lesestand | privates Gespräch | Vertrag | bis du sie löschst oder dein Konto löschst |
| Geräte und Sitzungen: Browser und System in Kurzform, Beginn, letzte Nutzung | Anmeldung, Übersicht deiner Geräte | Vertrag, Sicherheit (Art. 6 Abs. 1 f) | 30 Tage nach letzter Nutzung |
| Passkeys: öffentlicher Schlüssel, Name des Geräts | Anmeldung ohne Passwort, freiwillig | Vertrag | bis du sie entfernst |
| Schlüssel der Authenticator-App (verschlüsselt), Wiederherstellungscodes als Prüfwert | zweiter Faktor, freiwillig | Vertrag | bis du ihn ausschaltest |
| IP-Adresse | Verbindung, Schutz vor Missbrauch | Art. 6 Abs. 1 f | im Arbeitsspeicher während der Verbindung; Zähler gegen Missbrauch nur als verschlüsselter Prüfwert, höchstens bis zum Ablauf der Sperrfrist |
| Protokoll des Webservers: **gekürzte** IP-Adresse, Zeit, Adresse des Aufrufs, Ergebnis | Fehlersuche, Sicherheit | Art. 6 Abs. 1 f | 14 Tage |
| Meldungen mit dem Text der gemeldeten Nachricht, Notiz, Verlauf | Moderation | Art. 6 Abs. 1 c und f | 180 Tage nach Abschluss, länger nur bei laufender Maßnahme |
| Maßnahmen und Widersprüche | Durchsetzung der Regeln | Art. 6 Abs. 1 b, c und f | siehe [Löschkonzept](07-loeschkonzept.md) |
| Protokoll der Teamaktionen: wer, was, wann, Begründung | Nachvollziehbarkeit, Schutz vor Missbrauch durch das Team | Art. 6 Abs. 1 f | 【Frist festlegen, derzeit unbegrenzt】 |
| Mitteilungen in der App | Hinweise auf Erwähnungen und Entscheidungen | Vertrag | 60 Tage |
| Dank und geprüfte Beiträge | Rank im Profil, ohne Einfluss auf Rechte | Vertrag | bis zur Löschung des Kontos |
| Erinnerungen an Termine | Hinweis vor Beginn, freiwillig | Vertrag | bis 30 Tage nach dem Termin |
| Fehlerberichte der App: Fehlertext, Stelle im Programm, Version, Häufigkeit | Fehler beheben | Art. 6 Abs. 1 f | 30 Tage, ohne Bezug zu Konto oder IP-Adresse |
| Raumfreigaben, Einladungen, Anträge mit deiner freiwilligen Begründung | Zutritt zu geschützten Räumen | Vertrag | Antrag 30 Tage nach der Entscheidung; Freigabe bis zum Ablauf oder Entzug, danach 180 Tage |
| Zugangsentscheidungen mit Begründung, Beschwerden dazu | Nachvollziehbarkeit, Beschwerderecht | Vertrag; Art. 6 Abs. 1 f | 180 Tage, länger bei offener Beschwerde, laufender Gültigkeit oder bestehendem Ausschluss |
| Freiwillige Angaben zur Region: Land, Bundesland, Ort, Stadtteil, Postleitzahl | regionale Vorschläge, Auswertung nur als Summe ab 5, bei Orten ab 10 Personen | 【Einwilligung, Art. 6 Abs. 1 a, oder Vertrag】 | bis du sie löschst. Nie in deinem Profil, keine Ortung, keine Straße |
| Anfragen an den Support mit Verlauf | Hilfe | Vertrag; Art. 6 Abs. 1 f | 365 Tage nach Abschluss (`TICKET_RETENTION_DAYS`) |
| E-Mails an unsere Adressen mit Absender, Inhalt und Anhängen | Beantwortung | Vertrag; Art. 6 Abs. 1 c und f | 365 Tage (`MAIL_RETENTION_DAYS`), Spam 30 Tage |
| Von uns verschickte E-Mails: Art, Zeit, Zustellung, Adresse nur als Prüfwert und gekürzt | Zustellung, Fehlersuche | Art. 6 Abs. 1 f | Inhalt bis zur Übergabe, Übersicht 90 Tage, Newsletter 400 Tage |
| Adressen, die nichts mehr annehmen oder sich beschwert haben, als Prüfwert | keine weiteren E-Mails dorthin | Art. 6 Abs. 1 f | 【Frist festlegen, derzeit bis zur Freigabe durch das Team】 |
| Wünsche und Abstimmungen | Weiterentwicklung | Vertrag | bis zur Löschung; mit Stimmen anderer bleibt der Wunsch ohne deinen Namen |
| Fortschritt der ersten Schritte | Einstieg fortsetzen | Vertrag | bis zur Löschung des Kontos |
| Nutzungsstatistik: Tag der Nutzung mit einem Prüfwert deines Kontos | Zahl der aktiven Mitglieder | 【Art. 6 Abs. 1 f mit Widerspruch, zu prüfen】 | 35 Tage, danach nur Summen (730 Tage) |
| Geräteart, System, Browser, Bildschirmklasse, Version | Technik verbessern | 【zu prüfen, auch § 25 TDDDG】 | nur Tagessummen, ohne Bezug zu Konto oder IP-Adresse |
| Level, Auszeichnungen, gewähltes Aussehen, Summen dazu (zum Beispiel Zahl der Tage mit Beteiligung) | Anerkennung, ohne Einfluss auf Rechte | Vertrag | bis zur Löschung des Kontos; welche Tage es waren, speichern wir nicht |
| Eigene Startansicht, Ruhemodus | auf allen Geräten gleich | Vertrag | bis du sie änderst; der Ruhemodus bis zu seinem Ende |
| Hinweise fester Regeln in offenen Räumen: Regel, Verweis auf die Nachricht, Zeitpunkt | Schutz vor Spam und Belästigung; über Folgen entscheiden Menschen | 【Art. 6 Abs. 1 f, zu prüfen】 | 30 Tage, unbearbeitete 90 Tage |
| Zusagen und Merker bei Terminen | Teilnahme | Vertrag | 30 Tage nach dem Termin |
| Themen, denen du folgst | Vorschläge und Mitteilungen, freiwillig | Vertrag | bis du sie abwählst |

**Nur wenn eingeschaltet:**

| Daten | Wofür | Rechtsgrundlage (zu prüfen) | Wie lange |
|---|---|---|---|
| Ergebnis eines Nachweises: Art (Volljährigkeit oder Identität), Anbieter, Belegnummer ohne Personenbezug, Ende der Gültigkeit | Zutritt zu Räumen, die ihn verlangen | 【Art. 6 Abs. 1 a, b oder c】 | bis zum Ablauf, danach 30 Tage |
| Verkehrsmeldungen und Bestätigungen | Hinweise für die Region, ohne deinen Namen | Vertrag | 30 Tage nach Ablauf |
| Einträge im Marktplatz, Anzeigen mit Anbieter | Vermittlung | Vertrag; 【Anzeigen zu prüfen】 | 90 Tage nach dem Ende |
| Newsletter: E-Mail-Adresse, gewählte Themen, Zeitpunkt von Bestellung und Bestätigung | Versand | Einwilligung, Art. 6 Abs. 1 a | bis zur Abmeldung; der Nachweis der Einwilligung als Prüfwert 【Frist festlegen, üblich drei Jahre】 |
| Zugehörigkeit zur Safe Zone, Pseudonym, Einstellungen dort | Teilnahme am geschützten Bereich | 【voraussichtlich ausdrückliche Einwilligung, Art. 9 Abs. 2 a】 | bis du ihn verlässt oder ausgeschlossen wirst; ein Ausschluss bleibt gespeichert, damit er wirkt |

**Ausweiskopien, Fotos, Namen oder Geburtsdaten aus einer Prüfung speichern wir nicht.** Sie bleiben beim Prüfanbieter 【Name, Anschrift, Vertrag】.

**Pseudonym in der Safe Zone:** Andere Mitglieder und die Moderation des Bereichs sehen nur das Pseudonym. Die Verbindung zum Konto ist in der Datenbank gespeichert und für Betreiber mit Datenbankzugriff technisch einsehbar. Es bietet **keine vollständige Anonymität**.

Weitere Module: Spielzüge gemeinsamer Spiele (7 Tage nach Spielende). Regionen in ONYVIQ Signal speichern wir nicht: Deine Auswahl bleibt auf deinem Gerät.

**Vorregistrierung:** Bis dein Zugang freigegeben ist, sieht dich in der Community niemand. Du kannst dich jederzeit anmelden, deine Angaben ändern, deine Daten herunterladen oder das Konto löschen. Der Newsletter ist davon getrennt und freiwillig. Aufrufe der Startseite zählen wir nur als Tagessumme. Für die Planung sehen wir Summen zu Regionen und Interessen ab 5 Personen. Unbestätigte Vorregistrierungen löschen wir 【Frist festlegen; eine automatische Löschung gibt es noch nicht】.

## 4. Auf deinem Gerät

| Was | Wofür | Wie lange |
|---|---|---|
| Cookie `__Host-onyviq` | Anmeldung, unbedingt nötig | 30 Tage nach letzter Nutzung oder bis zur Abmeldung |
| Darstellung, zuletzt benutzte Emojis, Region | Bedienung | bis du sie löschst |
| Entwürfe, noch nicht gesendete Nachrichten | kein Textverlust | bis der Tab geschlossen wird |
| Dateien der App | schneller Start, Start ohne Netz | bis zur nächsten Version |

## 5. Empfänger

- **Hosting:** BlazingFast 【vollständige Firma und Anschrift】, Standort Niederlande. Vertrag zur Auftragsverarbeitung: 【abschließen, Datum】
- **E-Mail-Versand und -Empfang:** Resend 【vollständige Firma und Anschrift, Vertrag zur Auftragsverarbeitung, Rechtsgrundlage für die Übermittlung in die USA】. Resend verarbeitet Empfänger, Betreff und Inhalt der E-Mails, bei Post an uns auch die Anhänge. Öffnungen und Klicks erfassen wir nicht.
- **Ort der verschlüsselten Sicherungskopien:** 【Anbieter und Land】
- **Push-Mitteilungen, nur wenn du sie einschaltest:** Der Hersteller deines Browsers stellt sie zu, zum Beispiel Google, Apple oder Mozilla, auch außerhalb der EU. Die Mitteilung ist verschlüsselt und enthält weder Nachrichtentext noch Namen.
- **Behörden:** nur, wenn ein Gesetz uns verpflichtet.
- Links in Nachrichten öffnen fremde Seiten. Die App fragt vorher nach.

## 6. Sicherungskopien

Täglich entsteht eine verschlüsselte Kopie, die 14 Tage bleibt. Gelöschte Daten verschwinden daraus mit Ablauf dieser Zeit. Spielen wir eine Kopie zurück, werden zwischenzeitliche Kontolöschungen sofort erneut ausgeführt.

## 7. Deine Rechte

Auskunft, Berichtigung, Löschung, Einschränkung, Übertragbarkeit und Widerspruch. In der App: Profil → Konto und Sicherheit → Daten herunterladen oder Konto löschen. Sonst: 【E-Mail-Adresse】.
Du kannst dich bei einer Aufsichtsbehörde beschweren, etwa bei 【zuständige Behörde am Sitz des Betreibers】.

Beim Löschen hast du 7 Tage Zeit, es dir anders zu überlegen. Danach entfernen wir E-Mail-Adresse, Profil, Nachrichtentexte und Einstellungen. Übrig bleiben ein anonymer Platzhalter und Moderationsvorgänge bis zum Ende ihrer Frist. War das Konto gesperrt, behalten wir ein Jahr lang einen Prüfwert der E-Mail-Adresse, damit die Sperre nicht umgangen wird.

## 8. Automatische Entscheidungen

Es gibt keine automatischen Sperren. Automatisch begrenzt werden nur Sendetempo, doppelte Nachrichten und Anmeldeversuche. Über Maßnahmen entscheidet immer ein Mensch.

## Offene Fragen für die Prüfung

- Schon die Zugehörigkeit zur Safe Zone und Gespräche über Gesundheit, Gewalt oder Sexualität können besondere Daten nach Art. 9 DSGVO sein. Ist eine ausdrückliche Einwilligung nötig, und wie wird sie eingeholt und widerrufen?
- Datenschutz-Folgenabschätzung für Nachweise und Safe Zone vor deren Einschaltung.
- Vertrag und Rollenverteilung mit dem Prüfanbieter (Auftragsverarbeitung oder eigene Verantwortung).
- Das Interesse „Flirt“ und Angaben im Freitext können Rückschlüsse auf das Sexualleben erlauben (Art. 9 DSGVO). Reicht die freiwillige öffentliche Angabe oder braucht es eine ausdrückliche Einwilligung?
- Rechtsgrundlagen und Interessenabwägungen je Zeile der Tabelle.
- Eigene Nutzungsstatistik: Genügt der Widerspruch im Profil oder braucht sie eine Einwilligung?
- E-Mails an `datenschutz@` und `moderation@` können besondere Daten nach Art. 9 DSGVO enthalten und laufen über Resend. Ist das vertretbar oder braucht es einen anderen Weg?
- Newsletter: Wortlaut der Einwilligung in der App, Pflichtangaben in jeder Ausgabe (§ 7 UWG, § 5 DDG).
- Frist für das Protokoll der Teamaktionen. Die Datenbank verhindert Änderungen daran, eine automatische Löschung gibt es noch nicht.
- Datenschutz-Folgenabschätzung: für die geschlossene Phase nötig?
- § 25 TDDDG: Sind alle Einträge in Abschnitt 4 unbedingt erforderlich?
