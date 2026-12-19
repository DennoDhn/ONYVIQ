# Funktionsstatus (v0.5.0)

Legende: **Demo** = in der Vorschau benutzbar, lokal simuliert · **vorbereitet** = Struktur oder Vertrag vorhanden, nicht aktiv · **live-ready nach Prüfung** = Client-Logik fertig, braucht Server, Sicherheits- und Rechtsprüfung · **deaktiviert** = bewusst abgeschaltet · **entfernt** = nicht mehr Teil des Produkts

| Funktion | Status | Hinweis |
|---|---|---|
| Registrierung 18+ (Selbstauskunft) | Demo | Formular mit Ablehnung unter 18; nichts wird gesendet; lokal nur Nickname, Interessen, Zeitpunkt der Bestätigung |
| Technische Altersverifikation, Altersabzeichen, Prüfstufen | entfernt | Entscheidung vom 19.12.2026 |
| Jugendbereich (14–17) | entfernt | Entscheidung vom 19.12.2026 |
| Global Chat (Text + Emoji) | Demo | Antworten, Erwähnungen, Bearbeiten/Löschen, 5 Reaktionen, Suche, Speichern, Filter, Ansichten |
| Bilder und Videos im Global Chat | deaktiviert | Bewusst ausgeschlossen |
| Slow Mode, Burst-Limit, Spam-Prüfungen | live-ready nach Prüfung | Client-Spiegel; Server muss autoritativ prüfen |
| Räume (Lounges, Themen, Favoriten) | Demo | Rauminfo und Regeln; Raumvorschläge nur lokal |
| Private Nachrichten mit Kontaktanfrage | Demo | Annehmen, Ablehnen, Blockieren, Archiv, Favoriten, Stumm |
| Bilder in privaten Nachrichten | Demo | Nur nach Zustimmung der empfangenden Person, zuerst verdeckt, je Gespräch zurücknehmbar; nur lokale fiktive Bilder, kein Upload |
| Bilder und Kontaktanfragen abschalten | Demo | Profil → Privatsphäre |
| Profil, Status, Interessen, Themes, Effektstufen, Dichte, Schriftgröße | Demo | Lokal gespeichert |
| Themes OBSIDIAN, SAPHIR, PLATIN; Stufen Ruhig/Lebendig | Demo | Reduzierte Bewegung schaltet alle Animationen ab |
| Reputation, Ranks, Titel | Demo | Nur Anzeige; verleihen keine Rechte |
| Melden (inkl. „Mutmaßlich minderjährig“), Blockieren, Stummschalten | Demo | Meldungen erzeugen Demo-Fälle im Council |
| Einschränkung während einer Prüfung | vorbereitet | Rechteprüfung `restricted`: nur noch melden |
| Gesonderte Rollenprüfung für besondere Rollen | vorbereitet | Rechteprüfung `roleChecked`; Demo-Rollen gelten als geprüft (simuliert) |
| Council: Meldungen, Fallstatus, Maßnahmen | Demo | Zustandsautomat, Pflichtbegründung |
| Council: Audit | Demo | Simuliert, nicht manipulationssicher, JSON-Export |
| Council: Rechte-Matrix | Demo | Aus Code erzeugt |
| Council: Betrieb | Demo | Beispielwerte, klar gekennzeichnet |
| ONYVIQ Signal | vorbereitet | Typen, Regeln, Dienstvertrag; Feature-Flag `signal` aus |
| Places | deaktiviert | Feature-Flag `places` aus |
| Demo Studio (Szenarien, Lasttests) | Demo | Nicht Teil eines Produktivbuilds |
| PWA (Installation, Offline-Neustart, Update-Hinweis) | Demo | Service Worker cached nur App-Dateien und kleine Porträts |
| Benachrichtigungen (Ton, Vibration) | Demo | Lokal, opt-in; keine Push-Benachrichtigungen |
| Anmeldung, Backend-API | vorbereitet | `adapters/api` ist fail-closed |
| Push-Benachrichtigungen, E-Mail | deaktiviert | Nicht Bestandteil der Vorschau |
