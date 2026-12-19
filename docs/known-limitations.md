# Bekannte Grenzen (v0.5.0)

- **Kein Backend.** Alles ist lokal simuliert; andere Personen sehen eure Nachrichten nicht. Neuladen erzeugt einen neuen simulierten Verlauf, Einstellungen bleiben erhalten.
- **Keine echten Konten.** Die Registrierung ist eine Simulation; es wird nichts gesendet. Vorname, Nachname, Geburtsdatum, E-Mail und Passwort werden nach der Prüfung verworfen.
- **Keine Altersverifikation.** Das Alter ist eine Selbstauskunft. Das ist eine Produktentscheidung; ihre rechtlichen Folgen sind vor jedem Betrieb zu prüfen ([v0.5.md](v0.5.md), Abschnitt 2).
- **Keine echte Sicherheit.** Rollenwechsel im Demo Studio und die Rollenprüfung sind UI-Simulationen. Die Rechteprüfung im Client ersetzt keine serverseitige Autorisierung.
- **Audit nicht unveränderlich.** Das Demo-Audit liegt im Arbeitsspeicher und kann zurückgesetzt werden.
- **Lastwerte nur lokal.** Die Messwerte im Demo Studio beschreiben die Verarbeitung in diesem Browser, nicht die Kapazität eines Servers.
- **Endlicher Gesprächsvorrat.** 83 fiktive Gesprächsfäden. Ein Faden kehrt frühestens nach etwa 120 Nachrichten zurück; wer sehr weit zurückblättert, sieht Wiederholungen.
- **Antworten:** Folgt eine Antwort direkt auf die zitierte Nachricht, zeigt sie nur einen kleinen Hinweis statt des Zitats. Ein Tipp darauf springt zur Nachricht.
- **„Anhalten“** im Raum erscheint nur bei hoher Rate (ab 1 Nachricht/s). Darunter hält eigenes Scrollen den Verlauf an.
- **Suche** durchsucht nur den lokal geladenen Verlauf (bis zu 5.000 Nachrichten pro Kanal). Ältere Nachrichten sind begrenzt (simulierter Verlauf: 3.200 im Global Chat).
- **Porträts:** Herkunft und Lizenz sind nicht bestätigt; nur für die Demo ([Asset-Lizenzen](../assets/LICENSES.md)).
- **Rangaufstieg:** Es gibt noch keinen Aufstiegsablauf und daher keinen Glitzer-Moment.
- **Benachrichtigungen** nur als Ton oder Vibration in der offenen App, keine Push-Nachrichten. iOS unterstützt keine Vibration; Installation dort nur über „Teilen → Zum Home-Bildschirm“.
- **Bundle-Größe:** ein JavaScript-Paket (463 KB, 146 KB gzip). Code-Splitting ist geplant.
- **Browser:** automatisiert geprüft in Chromium (Mobil und Desktop). Safari und Firefox sind nicht automatisiert getestet.
