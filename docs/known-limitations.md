# Bekannte Grenzen

- **Kein Backend.** Alles ist lokal simuliert; andere Personen sehen eure Nachrichten nicht. Reload erzeugt einen neuen simulierten Verlauf (Einstellungen bleiben erhalten).
- **Keine echte Sicherheit.** Rollenwechsel im Demo Studio ist eine UI-Simulation. Die Rechteprüfung im Client ersetzt keine serverseitige Autorisierung.
- **Keine Altersprüfung.** Der Altersbereich wird in der Registrierungs-Simulation nur ausgewählt.
- **Audit nicht unveränderlich.** Das Demo-Audit liegt im Arbeitsspeicher und kann zurückgesetzt werden.
- **Lastwerte nur lokal.** Die Messwerte im Demo Studio beschreiben die Verarbeitung in diesem Browser, nicht die Kapazität eines Servers.
- **Suche** durchsucht nur den lokal geladenen Verlauf (bis zu 5.000 Nachrichten pro Kanal).
- **Ältere Nachrichten** sind begrenzt (simulierter Verlauf: 3.200 im Global Chat).
- **Benachrichtigungen** nur als Ton/Vibration in der offenen App, keine Push-Nachrichten.
- **iOS:** Installation nur über „Teilen → Zum Home-Bildschirm“; Vibration wird von iOS nicht unterstützt.
- **Bundle-Größe:** Ein JavaScript-Chunk (~410 KB, ~130 KB gzip); Code-Splitting ist geplant.
- **Visuelle Prüfung** automatisiert bei 320, 390, 768 und 1440 px in Chromium; andere Browser (Safari, Firefox) nicht automatisiert getestet.
