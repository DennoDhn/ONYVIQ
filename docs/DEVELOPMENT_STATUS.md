# Entwicklungsstand v0.6.0

Stand: 25.12.2026, Branch `develop/alpha`. `main` und die öffentliche Demo sind unverändert.

**Bereit:** Server, Live-App und Betriebswerkzeuge sind entwickelt und automatisiert geprüft.
**Fehlt für die geschlossene Alpha:** Installation auf dem VPS, Domain, Rechtstexte, Moderationsteam, Prüfung auf echten Telefonen.

## Statusbegriffe

| Status | Bedeutung |
|---|---|
| Offen | nicht begonnen |
| In Bearbeitung | ein Teil ist fertig, der Rest benannt |
| Implementiert | fertig, aber nicht vollständig nachweisbar geprüft |
| Getestet | automatisierte Prüfung bestanden ([Testbericht](TEST_REPORT.md)) |
| Abgenommen | vom Betreiber auf dem echten Server bestätigt |
| Extern blockiert | braucht Server, Geräte, Personen oder Fachleute |

Noch ist nichts „Abgenommen“, weil es noch keinen Zielserver gibt.

## Matrix der 38 Aufgaben

| Nr. | Aufgabe | Status | Nachweis oder Rest |
|---|---|---|---|
| P0-01 | Rechtlicher Rahmen | Extern blockiert | Fachliche Prüfung nötig, siehe [Checkliste](RELEASE_CHECKLIST.md) |
| P0-02 | Oberfläche von der Demo entkoppeln | Getestet | Zwei Adapter, zwei Builds |
| P0-03 | Servergrundlage | Getestet | Servertests, Installation in der CI |
| P0-04 | Datenbankschema und Migrationen | Getestet | wiederholt, parallel, fehlerhaft, verändert |
| P0-05 | Konten und Sitzungen | Getestet | Servertests, zwei unabhängige Browser |
| P0-06 | Rechte serverseitig | Getestet | Servertests aus Sicht fremder Konten |
| P0-07 | Echtzeit und Global Chat | Getestet | gleichzeitige Schreiber, Abbruch, Neustart |
| P0-08 | Private Nachrichten und Kontakte | Getestet | Dritte erhalten keinen Inhalt, Block wirkt sofort |
| P0-09 | Spam- und Täuschungsschutz | Getestet | Limits je Konto und Adresse, ähnliche Namen |
| P0-10 | Wirksame Moderation | Getestet | Pause, Raumverbot, Einschränkung, Sperre, Widerspruch |
| P0-11 | Löschung, Auskunft, Fristen | Getestet | auch nach Einspielen eines alten Backups; Fristen rechtlich zu bestätigen |
| P0-12 | VPS, Domain, TLS | Extern blockiert | Skripte in der CI geprüft; echtes Zertifikat braucht die Domain |
| P0-13 | Auslieferungsprozess | In Bearbeitung | Update und Rollback in der CI geprüft; Rest: Branch-Schutz für `main` in GitHub einschalten |
| P0-14 | Backup und Wiederherstellung | Getestet | verschlüsselt, in der CI zurückgespielt; zweiter Ort beim Einrichten |
| P0-15 | Logging und Monitoring | In Bearbeitung | Ausfall wird erkannt; Rest: `ALERT_URL`, externe Prüfung. Fehler in der App werden nicht gesammelt |
| P0-16 | Sicherheitshärtung, externe Prüfung | Extern blockiert | Härtung umgesetzt; unabhängiger Test fehlt |
| P0-17 | Demo und Produkt trennen | Getestet | Build bricht bei Demo-Inhalten ab |
| P0-18 | Kritische Frontendfehler | Getestet | Liste unten |
| P0-19 | Integrations- und Lasttests | In Bearbeitung | Integration und lokale Last geprüft; Rest: Messung auf dem VPS, Dauerlauf |
| P0-20 | Moderationsbetrieb | Extern blockiert | Personen und Probelauf nötig |
| P1-01 | Räume | Getestet | Mitgliedschaft, Slow Mode, Schließen, Host nur im eigenen Raum |
| P1-02 | Profile und Privatsphäre | Getestet | Schalter aus Sicht eines zweiten Kontos |
| P1-03 | Administration | Implementiert | Konten, Rollen, Räume, Einladungen, Widersprüche, Betrieb. Serverseite getestet, Oberfläche teilweise |
| P1-04 | Benachrichtigungen | Implementiert | Regeln und Datensparsamkeit getestet; Zustellung auf echten Geräten offen |
| P1-05 | PWA und Versionswechsel | Getestet | Offline-Start und Update ohne Verlust des Entwurfs |
| P1-06 | Echte Geräte und Browser | Extern blockiert | Safari- und Firefox-Engine in der CI; echte Geräte fehlen |
| P1-07 | Barrierefreiheit | In Bearbeitung | keine schweren axe-Befunde, Tastaturweg geprüft; Rest: Screenreader, sehr niedrige Ansichten (siehe Grenzen) |
| P1-08 | Onboarding | Implementiert | Test mit fünf Personen fehlt |
| P1-09 | Ladegröße | Getestet | 118,7 kB gzip, Grenze 120 kB in jedem Build |
| P1-10 | Betriebshandbuch | Implementiert | Probe durch eine zweite Person fehlt |
| P2-01 | Private Bilder | Getestet | nur technische Grundlage, abgeschaltet |
| P2-02 | CSS zusammenführen | Offen | keine Auswirkung auf Funktionen |
| P2-03 | Suche im gesamten Verlauf | Getestet | p95 65 ms bei 1 Mio. Nachrichten |
| P2-04 | Ränge und Reputation | Offen | Anzeige vorhanden, kein Aufstieg |
| P2-05 | Passkeys und Zwei-Faktor | In Bearbeitung | Zwei-Faktor für alle fertig, Passkeys offen |
| P3-01 | ONYVIQ Signal | Offen | Regeln und Typen vorbereitet, abgeschaltet |
| P3-02 | Mehrere Server | Offen | derzeit nicht nötig |
| P3-03 | Store-Apps | Offen | – |

**Summe:** 19 Getestet · 4 Implementiert · 5 In Bearbeitung · 5 Extern blockiert · 5 Offen · 0 Abgenommen

## Behobene Fehler

- Kontosperren und Schreibpausen wirken sofort, auch in offenen Sitzungen.
- Ohne Verbindung steht „wird gesendet“ statt „gesendet“. Nach dem Wiederverbinden wird genau einmal zugestellt.
- Online-Status, Lesebestätigung, Interessen und Anfragen folgen den Schaltern.
- Beschädigte Links führen zurück in die App statt auf eine leere Seite.
- Entwürfe, Filter und Emojis verschwinden beim Abmelden und Zurücksetzen.
- Regeln gelten nicht mehr nur im Eingabefeld.
- Täuschend ähnliche Nicknames werden abgelehnt, harmlose wie „Steamfan“ angenommen.
- Blockieren und Entblocken endet nicht mehr in einer Sackgasse.
- Niemand entscheidet Fälle gegen sich selbst. Eskalierte Fälle brauchen eine höhere Rolle.
- Bearbeiten ist im Slow Mode möglich. Hosts erreichen ihren Bereich.
- Zusammengesetzte Emojis bleiben erhalten.
- Die Registrierung beginnt oben. Die Demo-Kennzeichnung ist auch mobil sichtbar.
- Lange offene Apps suchen regelmäßig nach neuen Versionen.
- **Während der Entwicklung gefunden:** Die Suche nach seltenen Wörtern brauchte bei 1 Mio. Nachrichten über 3 Sekunden (jetzt 65 ms). Ein anderer Webserver auf Port 80 oder fehlendes IPv6 hätte die Installation abgebrochen.

## Bekannte Grenzen

- Kapazität auf dem VPS ist nicht gemessen ([Messwerte](TEST_REPORT.md#ressourcen)).
- Das Alter ist eine Selbstauskunft.
- Private Nachrichten sind nicht Ende-zu-Ende-verschlüsselt.
- Ältere Nachrichten als die letzten 5.000 eines Raums findet die Suche nur nach ganzen Wörtern.
- Bei sehr niedriger Ansicht (quer gehaltenes Telefon, 640 × 360) sind zwei bis drei Nachrichten sichtbar, nicht vier.
- Ein Server ohne Ausfallersatz: Bei Updates ist die Verbindung für einige Sekunden unterbrochen.
- Herkunft und Lizenz der Demo-Porträts sind nicht bestätigt. Sie sind nur in der Demo enthalten.
