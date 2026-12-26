# ONYVIQ 0.8.3 · Mobile Fehlerbehebung und Update-Weg

**BUG-001 bleibt offen, bis der Test auf dem iPhone 11 des Betreibers bestanden ist.** Alle Ergebnisse hier stammen aus emulierten Geräten.

## Ursache von BUG-001

1. **Der Fehler selbst (0.8.1):** Die gedrehte Metalltextur im Lichtbogen ragte unsichtbar über den Bildschirm. Bei 414 px Breite war die Seite 616 px breit. 0.8.2 hat das behoben.
2. **Warum er blieb:** 0.8.1 hatte im Browser einen Service Worker hinterlassen. Er lieferte die Seite aus seinem Speicher, bis jemand auf „Aktualisieren“ tippte. Diesen Hinweis gab es nur nach der Anmeldung. Auf der Startseite blieb das Gerät bei 0.8.1, auch nach beliebig vielen Neuladevorgängen.

Nachgestellt mit den unveränderten Builds, 414 × 896, Server auf 0.8.2:

| Browser | geladene Version | Seite | verschiebbar |
|---|---|---|---|
| hatte vorher 0.8.1, viermal neu geladen | 0.8.1 | 616 px | 202 px |
| ohne Vorgeschichte | 0.8.2 | 414 px | 0 px |
| hatte vorher 0.8.1, Server auf 0.8.3, zweites Öffnen | 0.8.3 | 414 px | 0 px |

**Warum die Tests es nicht sahen:** Alle Breitentests liefen in leeren Browsern mit blockiertem Service Worker.

## Update-Weg

- Seite, `sw.js`, `push.js` und Manifest werden jedes Mal nachgefragt (`no-cache`, 304 bei gleichem Stand). Dateien unter `/assets/` tragen einen Hash im Namen und gelten ein Jahr.
- Die Seite kommt vom Server. Nach 3,5 Sekunden ohne Antwort, bei Serverfehlern oder ohne Netz startet die gespeicherte.
- Ein neuer Service Worker übernimmt sofort und lädt nichts neu. Die Dateien der Version davor bleiben, bis keine offene Seite sie braucht.
- Offene Seiten zeigen „Aktualisieren“, sobald der Service Worker oder der Server eine andere Version meldet. Bleibt der Unterschied nach dem Antippen bestehen, kommt kein zweites Angebot.
- Entwürfe, wartende Nachrichten und Anmeldung bleiben erhalten.
- **Einmalige Grenze:** Geräte mit 0.8.1 oder 0.8.2 können beim ersten Öffnen nach dem Update noch kurz die alte Seite zeigen, weil dort der alte Service Worker entscheidet. Ab dem zweiten Öffnen läuft 0.8.3. Eine dabei offene Seite von 0.8.1 oder 0.8.2 kann sich einmal selbst neu laden. Entwürfe und Anmeldung bleiben, ein gerade ausgefülltes Formular nicht.

## Weitere Korrekturen

- Eingaben unter 16 px auf großen Handys im Querformat und Tablets: iOS zoomte hinein, danach ließ sich die Seite verschieben.
- Audit im Council auf Handy und Tablet: Einträge untereinander statt einer 640 px breiten Tabelle.
- Auswahlfelder in WebKit hellgrau, „Sympathisch“ umgebrochen, doppelter Rahmen im Suchfeld.
- Änderten zwei Personen fast gleichzeitig dieselbe Nachricht, meldete der Server eine Änderungsnummer nie. Nichts ging verloren, aber jede offene App fragte unnötig nach.
- Der Service Worker lädt höchstens vier Dateien gleichzeitig, passend zur Verbindungsgrenze in Nginx.

## Tests

| Bereich | Datei | Engines |
|---|---|---|
| Update von 0.8.1 und 0.8.2, auch von 0.8.1 mit wartendem 0.8.2 (vermutlicher Zustand des gemeldeten iPhones), nächste Version, zwei Tabs, langsames und fehlendes Netz, Versionsunterschied, Rollback | `tests/live/update.spec.ts` | Chromium, WebKit, Firefox |
| Alle Ansichten und Dialoge, drei Themes, 11 Größen von 320 bis 1440 px, Messung in jedem Bild | `tests/live/mobile.spec.ts` | Chromium, WebKit, Firefox |
| Gegenprobe: der alte Fehler, absichtlich eingebaut, muss auffallen | `tests/live/mobile.spec.ts` | Chromium, WebKit, Firefox |
| Update, Rollback und Neuanfang ausgehend vom Release 0.8.2 | `deploy/test/upgrade.sh` | CI, Ubuntu 24.04 |

## Offen: Abnahme auf dem iPhone 11

1. Nach der Installation die Seite öffnen, zehn Sekunden warten, schließen und erneut öffnen. Dasselbe in der App auf dem Home-Bildschirm: Sie hat einen eigenen Speicher.
2. Unten auf der Startseite muss „Version 0.8.3“ stehen. Fehlt die Zeile, läuft noch eine ältere Version.
3. Start, Anmeldung und Registrierung seitlich und schräg schieben, hoch und quer, mit ein- und ausgeblendeter Adressleiste.
4. In ein Eingabefeld tippen: kein Zoom, Eingabe über der Tastatur sichtbar.
5. Nach dem nächsten Update muss die Leiste „Aktualisieren“ erscheinen. Der Entwurf bleibt.

Nicht emulierbar: Adressleiste und Gummiband von iOS, Bildschirmtastatur, installierte App, Speicherbereinigung durch iOS.
