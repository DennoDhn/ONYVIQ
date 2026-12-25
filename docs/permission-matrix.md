# Rechte-Matrix

Quelle: `src/domain/permissions.ts` (diese Tabelle wurde aus dem Code erzeugt). Geprüft durch `tests/unit/permissions.test.ts`.

## Grundsätze

1. **Default Deny** – erlaubt ist nur, was eine Rolle ausdrücklich gewährt.
2. **Reihenfolge der Prüfung:** Account gesperrt → Konto eingeschränkt → nur eigene Inhalte (`*.own`) → Rollen (Rollenprüfung, Probezeit, Scope).
3. **Eingeschränkte Konten** (z. B. während einer Prüfung wegen mutmaßlicher Minderjährigkeit) dürfen nur noch melden. Lesen ist keine Berechtigung.
4. **Besondere Rollen** (alles außer `member`) wirken nur nach einer **gesonderten Rollenprüfung** (`roleChecked`), getrennt von der Registrierung. Sie wird nie aus Rang, Titel oder Aktivität abgeleitet.
5. **Scope:** Rollen können auf einen Raum, einen geschützten Bereich, eine Region, einen Fall oder eine Location begrenzt sein (z. B. Host nur für den eigenen Raum).
6. **Probezeit** entzieht folgenreiche Rechte: `user.suspend`, `role.assign`, `room.close`, `article.publish`, `flags.manage`, `trust.review`, `trust.appeal`, `area.manage`.
7. **Keine Eigenzuweisung** von Rollen; besondere Rollen nur an Personen mit bestandener Rollenprüfung. Jede Vergabe trägt Vergebende und Zeitpunkt (`grantedBy`, `grantedAt`). Es gibt keine automatischen Administrationsrechte.
8. **Kosmetischer Status, Reputation und Berechtigungen sind getrennt.** Rang, Titel und Kosmetik verleihen **keine** Rechte.
9. Es gibt keine Altersbereiche mehr: ONYVIQ ist nur für Erwachsene (18+, Selbstauskunft).
10. In der Live-App prüft der Server jede Anfrage mit denselben Regeln und lädt die Rollen aus der Datenbank. Team-Rechte gelten zusätzlich nur in Sitzungen mit zweitem Faktor. In der Demo ist die Prüfung eine Simulation im Browser.
11. **Geschützte Räume sind für plattformweite Rollen verschlossen**, auch für Administration und Inhaber. Inhalte und Fälle aus Räumen mit Einladung, Freigabe oder Nachweis und aus geschützten Bereichen sieht nur, wer dort eigens zugewiesen ist. Zuweisungen stehen im Protokoll.
12. **Zugang ist kein Recht einer Rolle.** Wer über Anträge entscheidet (`trustreviewer`), sieht weder Räume noch Fälle. Moderation sieht keine Nachweise und keine Anträge.
13. **Vier Augen:** Niemand entscheidet über den eigenen Antrag. Über eine Beschwerde entscheidet nie die Person, die zuvor entschieden hat. Niemand gibt den eigenen Raumvorschlag frei.

## Rollen × Berechtigungen

| Berechtigung | member | supporter | scout | host | eventmanager | reporter | journalist | photographer | factchecker | editor | locationmanager | communitymanager | moderator | senior-moderator | trustreviewer | administrator | owner |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Nachrichten senden (`message.send`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Eigene Nachrichten bearbeiten (`message.edit.own`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Eigene Nachrichten löschen (`message.delete.own`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Nachrichten entfernen (Moderation) (`message.remove`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Melden (`report.create`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Meldungen einsehen (`report.read`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Meldungen zuweisen (`report.assign`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Meldungen abschließen (`report.resolve`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Meldungen eskalieren (`report.escalate`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Eskalierte Meldungen entscheiden (`report.handle.escalated`) | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | · | ✓ | ✓ |
| Verwarnen (`user.warn`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Zeitlich stummschalten (`user.timeout`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Account sperren (`user.suspend`) | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | · | ✓ | ✓ |
| Konten verwalten (`user.manage`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Einladungen verwalten (`invite.manage`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Raum vorschlagen (`room.propose`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Raum erstellen (`room.create`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Eigenen Raum bearbeiten (`room.update.own`) | · | · | · | ✓ | · | · | · | · | · | · | · | · | · | · | · | · | · |
| Räume bearbeiten (`room.update`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Räume schließen (`room.close`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Slow Mode steuern (`room.slowmode`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Zugang zum eigenen Raum verwalten (`room.members.own`) | · | · | · | ✓ | · | · | · | · | · | · | · | · | · | · | · | · | · |
| Zugang zu Räumen entziehen (`room.members`) | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ | · | ✓ | ✓ |
| Themenwelten und Raumvorlagen verwalten (`structure.manage`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Geschützte Bereiche einrichten (`area.manage`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Zugangsanträge entscheiden (`trust.review`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | · | ✓ |
| Beschwerden zu Zugängen entscheiden (`trust.appeal`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Veranstaltung einreichen (`event.submit`) | · | · | · | ✓ | ✓ | · | · | · | · | · | · | ✓ | · | · | · | · | · |
| Veranstaltung freigeben (`event.approve`) | · | · | · | · | · | · | · | · | · | · | · | ✓ | · | · | · | ✓ | ✓ |
| Artikel entwerfen (`article.draft`) | · | · | · | · | · | ✓ | ✓ | · | · | ✓ | · | · | · | · | · | · | · |
| Artikel prüfen (`article.review`) | · | · | · | · | · | · | · | · | ✓ | ✓ | · | · | · | · | · | · | · |
| Artikel veröffentlichen (`article.publish`) | · | · | · | · | · | · | · | · | · | ✓ | · | · | · | · | · | · | · |
| Eigene Location pflegen (`location.update.own`) | · | · | · | · | · | · | · | · | · | · | ✓ | · | · | · | · | · | · |
| Supporttickets bearbeiten (`support.handle`) | · | ✓ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| Rollen vergeben (`role.assign`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | ✓ |
| Audit einsehen (`audit.read`) | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ | · | ✓ | ✓ |
| Feature Flags verwalten (`flags.manage`) | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✓ |
| Council-Arbeitsbereich (`council.access`) | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
