# Funktionsstatus

Legende: **Demo** = in der Vorschau benutzbar, lokal simuliert · **vorbereitet** = Struktur/Vertrag vorhanden, nicht aktiv · **live-ready nach Prüfung** = Client-Logik fertig, braucht Server, Sicherheits- und Rechtsprüfung · **deaktiviert** = bewusst abgeschaltet

| Funktion | Status | Hinweis |
|---|---|---|
| Global Chat (Text + Emoji) | Demo | Antworten, Erwähnungen, Bearbeiten/Löschen, 5 Reaktionen, Suche, Speichern, Filter, Ansichten, Lesemodus |
| Bilder im Global Chat | deaktiviert | Bewusst ausgeschlossen |
| Slow Mode, Burst-Limit, Spam-Prüfungen | live-ready nach Prüfung | Client-Spiegel; Server muss autoritativ prüfen |
| Räume (Lounges, Themen, Favoriten) | Demo | Raumvorschläge werden nur lokal vermerkt |
| Private Nachrichten mit Anfrage | Demo | Annahme/Ablehnung/Blockieren, Archiv, Favoriten, Stumm |
| Bilder in privaten Erwachsenen-Chats | Demo | Nur lokale fiktive Illustrationen, geschützte Vorschau; kein Upload |
| Altersbereiche 14–17 / 18+ | Demo | Trennung in UI und Rechten; **keine echte Altersprüfung** |
| Profil, Status, Interessen, Themes, Dichte, Schriftgröße | Demo | Lokal gespeichert |
| Reputation, Ränge, Titel | Demo | Nur Anzeige; verleihen keine Rechte |
| Melden, Blockieren, Stummschalten | Demo | Meldungen erzeugen Demo-Fälle im Council |
| Council: Meldungen, Fallstatus, Maßnahmen | Demo | Zustandsautomat, Pflichtbegründung |
| Council: Audit | Demo | Simuliert, nicht manipulationssicher, JSON-Export |
| Council: Rechte-Matrix und Richtlinien-Proben | Demo | Aus Code erzeugt |
| Council: Betrieb | Demo | Beispielwerte, klar gekennzeichnet |
| Demo Studio (Szenarien, Lasttests) | Demo | Nicht Teil eines Produktivbuilds |
| PWA (Installation, Offline-Shell, Update-Hinweis) | Demo | Service Worker cached nur App-Dateien |
| Benachrichtigungen (Ton, Vibration) | Demo | Lokal, opt-in; keine Push-Benachrichtigungen |
| Registrierung / Anmeldung | vorbereitet | Nur simuliert; kein Request |
| Backend-API | vorbereitet | `adapters/api` ist fail-closed |
| Signal-/Places-Module | deaktiviert | Feature-Flags `signal`, `places` = aus |
| Push-Benachrichtigungen, E-Mail | deaktiviert | Nicht Bestandteil der Vorschau |
